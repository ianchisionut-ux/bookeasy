const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
function load(path, imports = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  })
  const exports = {}
  new Function('require','exports',outputText)(id => imports[id], exports)
  return exports
}
const catalog = load('lib/business-categories.ts')
const { groupFor, filterPins, mapGroups } = load('app/harta/map-filters.ts', {'../../lib/business-categories':catalog})
const pins = ['NAILS','BARBER_SHOP','CLINICA','SERVICE_AUTO','PENSIUNE','GROOMING','LOC_JOACA'].map(category=>({category}))
const groups = mapGroups(pins).map(group=>group.id)
assert.equal(groups.length, 6)
assert.equal(groupFor('BARBER_SHOP'), 'beauty')
assert.equal(groupFor('MEDICAL'), 'health')
assert.equal(groupFor('CABANA'), 'accommodation')
assert.equal(mapGroups([...pins, {category:'CURSURI'}]).length, 7)
assert.deepEqual(filterPins(pins, ['auto','health','beauty'], 'ALL'), pins.slice(4))
assert.deepEqual(filterPins(pins, [], 'COAFURA_FRIZERIE'), [pins[1]])
assert.deepEqual(filterPins(pins, ['beauty'], 'NAILS'), [])
assert.deepEqual(filterPins(pins, groups, 'ALL'), [])
assert.deepEqual(filterPins(pins, [], 'ALL'), pins)
for (const category of catalog.PUBLIC_CATEGORY_DATABASE_VALUES) {
  const input = [{category}]
  const hidden = mapGroups(input).map(group=>group.id)
  assert.deepEqual(filterPins(input,hidden,'ALL'),[])
}
console.log('PASS map toggles, multiple exclusions, subcategories, old categories and reset')
