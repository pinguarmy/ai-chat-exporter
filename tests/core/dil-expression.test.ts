import { describe, expect, it } from 'vitest'
import {
  DIL_LIMITS,
  DilError,
  Env,
  Evaluator,
  createGlobalEnv,
  decodeJsEscapes,
  matchBrace,
  parseDilExpression,
  type Value
} from '../../src/core/dil-expression'

function run(source: string, vars: Record<string, Value> = {}): Value {
  const env = new Env(createGlobalEnv())
  for (const [name, value] of Object.entries(vars)) env.define(name, value)
  return new Evaluator().evaluate(parseDilExpression(source), env)
}

function fails(source: string, vars: Record<string, Value> = {}): void {
  expect(() => run(source, vars)).toThrow(DilError)
}

describe('DIL expression evaluator', () => {
  it('evaluates arithmetic, comparisons, logic and ternaries with JS semantics', () => {
    expect(run('43+2*266/5')).toBe(43 + (2 * 266) / 5)
    expect(run('2**3**2')).toBe(512)
    expect(run('-(3) + +"4"')).toBe(1)
    expect(run('7 % 4')).toBe(3)
    expect(run('k*d>80?"over":k*d===80?"at":"under"', { k: 20, d: 4 })).toBe('at')
    expect(run('1 == "1"')).toBe(true)
    expect(run('1 === "1"')).toBe(false)
    expect(run('null ?? "x"')).toBe('x')
    expect(run('0 || "y"')).toBe('y')
    expect(run('"a" < "b" && 2 >= 2')).toBe(true)
    expect(run('!0')).toBe(true)
    expect(run('typeof x', { x: 'a' })).toBe('string')
    expect(run('"n=" + 1 + 2')).toBe('n=12')
    expect(run('a?.b ?? "none"', { a: null })).toBe('none')
  })

  it('supports the built-ins seen in Intelligent UI replies', () => {
    expect(run('Math.max(6,Math.ceil(5*1.15),3)')).toBe(6)
    expect(run('Math.abs(80-100)')).toBe(20)
    expect(run('Number((3*120/5).toFixed(1))')).toBe(72)
    expect(run('(0.1+0.2).toFixed(2)')).toBe('0.30')
    expect(run('Array.from({length:6},(_,i)=>i)')).toEqual([0, 1, 2, 3, 4, 5])
    expect(run('[1,2,3].map(x=>x*2).join(" ")')).toBe('2 4 6')
    expect(run('[3,1,2].filter(x=>x>1).reduce((a,b)=>a+b,0)')).toBe(5)
    expect(run('Object.keys({"a":1,b:2})')).toEqual(['a', 'b'])
    expect(run('String(12).padStart(4,"0")')).toBe('0012')
    expect(run('parseInt("42px") + parseFloat("1.5")')).toBe(43.5)
    expect(run('isNaN("x") && isFinite(3)')).toBe(true)
    expect(run('Array.isArray([1]) && Number.isFinite(1)')).toBe(true)
  })

  it('evaluates template literals and arrow functions with block bodies', () => {
    expect(run('`${k}\\\\times${d}=${k*d}`', { k: 20, d: 5 })).toBe('20\\times5=100')
    const path = run(
      'Array.from({length:3},(_,j)=>{const x=10+j*1.4;return `${j===0?"M":"L"}${35+x},${225-c/x}`}).join(" ")',
      { c: 2700 }
    )
    expect(path).toBe(
      `M45,${225 - 2700 / 10} L46.4,${225 - 2700 / 11.4} L47.8,${225 - 2700 / 12.8}`
    )
    expect(run('((n)=>{if(n>1){return "many"}return "one"})(2)')).toBe('many')
  })

  it('decodes JS string escapes and matches braces across strings and templates', () => {
    expect(decodeJsEscapes('\\\\frac{1}{2}')).toBe('\\frac{1}{2}')
    expect(decodeJsEscapes('a\\nb\\u0041\\x42')).toBe('a\nbAB')
    const source = '{a + "}" + `${ {b:1}.b }`} tail'
    expect(matchBrace(source, 0)).toBe(source.indexOf(' tail'))
    expect(matchBrace('{ "unclosed }', 0)).toBe(-1)
  })

  it('rejects syntax outside the supported subset', () => {
    for (const source of [
      'a = 1',
      'new Date()',
      'function f() {}',
      'x => { while (true) {} }',
      '...a',
      'a++',
      'import("x")',
      'this',
      '/re/.test(s)',
      'a in b'
    ])
      expect(() => parseDilExpression(source), source).toThrow(DilError)
  })

  it('blocks prototype access, non-allowlisted properties and host functions', () => {
    fails('"".constructor')
    fails('"".constructor.constructor("return 1")()')
    fails('[].constructor')
    fails('({}).__proto__')
    fails('o["__proto__"]', { o: Object.create(null) as Value })
    fails('Math.constructor')
    fails('Array.prototype')
    fails('"x".localeCompare("y")')
    fails('[1].push(2)')
    fails('globalThis')
    fails('window')
    fails('eval("1")')
    fails('Function("return 1")')
    fails('DIL.useState(1)')
    fails('Math.random()')
    fails('(1).toString.call(2)')
    expect(run('o.missing', { o: Object.create(null) as Value })).toBeUndefined()
  })

  it('stops hostile inputs quickly with a DilError', () => {
    const started = Date.now()
    fails('Array.from({length:1e9})')
    fails('Array.from({length:5000},()=>Array.from({length:5000},()=>1))')
    fails('"x".repeat(1e9)')
    fails('"ab".padStart(1e9)')
    fails('Array.from({length:9000},(_,i)=>i).map(()=>"x".repeat(100)).join("")')
    // Unbounded recursion through a closure defined in a block body.
    fails('((n)=>{const f=m=>f(m+1);return f(n)})(0)')
    // Exponential work hits the step budget.
    fails(
      'Array.from({length:9000},()=>Array.from({length:9000},()=>0).length).reduce((a,b)=>a+b,0)'
    )
    fails(
      '(' +
        '('.repeat(DIL_LIMITS.parseDepth + 10) +
        '1' +
        ')'.repeat(DIL_LIMITS.parseDepth + 10) +
        ')'
    )
    fails('x'.repeat(DIL_LIMITS.expressionLength + 1))
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('computed object keys', () => {
  it('builds the object but refuses prototype keys', () => {
    expect(run('({["a-"+n]:1})["a-2"]', { n: 2 })).toBe(1)
    fails('({["__proto__"]:1})')
  })
})
