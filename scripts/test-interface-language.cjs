const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const ts = require('typescript')
const root = path.join(__dirname, '..')
const code = fs.readFileSync(path.join(root, 'lib/interface-language.ts'), 'utf8')
const js = ts.transpileModule(code, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText
const translation = {}
new Function('require','exports',js)(require,translation)
const catalogs = ['business','admin','guides','articles','legal','customer','common'].map(file => {
  const dict = JSON.parse(fs.readFileSync(path.join(root, 'public/i18n', file + '.json'), 'utf8'))
  for (const [key,label] of Object.entries(dict)) {
    assert.equal(typeof label, 'string', key)
    assert.ok(label.trim() && key.trim(), file)
    const slots = text => Array.from(new Set(text.match(/\{\d+\}/g) || [])).sort()
    assert.deepEqual(slots(key),slots(label),key)
  }
  return dict
})
const t = translation.makeTranslator(catalogs)
assert.equal(t('Programări online.'), 'Book online.')
assert.equal(t('  Aproape de tine.\n'), '  Near you.\n')
assert.equal(t('Serviciu sau afacere…'), 'Service or business…')
assert.equal(t('9 locuri în Zalău'), '9 places in Zalău')
assert.equal(t('2 locuri libere azi în Zalău'), '2 places available today in Zalău')
assert.equal(t('9 locuri pe platformă'), '9 places on BookEasy')
for (const s of ['Înscrieri și statistici','Creează cont','Azi','Coafură & frizerie','Termeni și condiții','Rezervă online','Pensiune','Conturi create','Setări','Înapoi la hartă']) assert.notEqual(t(s),s)
for (const s of ['Ana Maria', '12:00', 'guest@domain.example', '0744000000', 'https://bookeasy.ro/exemplu', 'STERGE','2027-01-03']) assert.equal(t(s),s)
console.log('PASS bilingual labels, template arguments, date, private literals, booking and Superadmin')
