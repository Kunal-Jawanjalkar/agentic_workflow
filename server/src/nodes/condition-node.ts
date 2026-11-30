import { HttpStatus, Injectable } from '@nestjs/common'

import { HttpDetailException } from '../common/http-detail.exception'

import { isPlainObject } from './llm-shared'
import {
  NodeExecutionContext,
  NodeExecutionResult,
  NodeExecutor,
  NodeTypeDescriptor,
} from './node.types'

export interface ConditionNodeConfig {
  expression: string
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean }
  | { type: 'null'; value: null }
  | { type: 'ident'; value: string }
  | { type: 'op'; value: string }
  | { type: 'lparen' }
  | { type: 'rparen' }

function tokenizeCondition(raw: string): Token[] {
  const input = raw.trim()
  const tokens: Token[] = []
  let i = 0

  while (i < input.length) {
    const ch = input[i]!
    if (/\s/.test(ch)) {
      i += 1
      continue
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' })
      i += 1
      continue
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' })
      i += 1
      continue
    }

    // Strip optional {{ ... }} wrappers directly around variable paths.
    if (input.slice(i, i + 2) === '{{') {
      const closeIdx = input.indexOf('}}', i + 2)
      if (closeIdx === -1) {
        throw new Error('Unclosed "{{" template in condition expression')
      }
      const path = input.slice(i + 2, closeIdx).trim()
      if (!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(path)) {
        throw new Error(`Invalid variable path "{{ ${path} }}"`)
      }
      tokens.push({ type: 'ident', value: path })
      i = closeIdx + 2
      continue
    }

    // Quoted string literals
    if (ch === '"' || ch === "'") {
      const quote = ch
      i += 1
      let str = ''
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          str += input[i + 1]
          i += 2
          continue
        }
        str += input[i]
        i += 1
      }
      if (i >= input.length) {
        throw new Error('Unterminated string literal in condition expression')
      }
      i += 1
      tokens.push({ type: 'string', value: str })
      continue
    }

    // Multi-character operators
    const three = input.slice(i, i + 3)
    if (three === '===' || three === '!==') {
      tokens.push({ type: 'op', value: three })
      i += 3
      continue
    }
    const two = input.slice(i, i + 2)
    if (two === '&&' || two === '||' || two === '==' || two === '!=' || two === '>=' || two === '<=') {
      tokens.push({ type: 'op', value: two })
      i += 2
      continue
    }

    if (ch === '!' || ch === '>' || ch === '<') {
      tokens.push({ type: 'op', value: ch })
      i += 1
      continue
    }

    // Number literal (supports leading minus if unary / start or after operator/paren)
    const prev = tokens[tokens.length - 1]
    const canBeNegativeNumber =
      ch === '-' &&
      /\d/.test(input[i + 1] ?? '') &&
      (!prev || prev.type === 'op' || prev.type === 'lparen')
    if (/\d/.test(ch) || canBeNegativeNumber) {
      let j = i + (ch === '-' ? 1 : 0)
      while (j < input.length && /[\d.]/.test(input[j]!)) {
        j += 1
      }
      const num = Number(input.slice(i, j))
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid number literal "${input.slice(i, j)}"`)
      }
      tokens.push({ type: 'number', value: num })
      i = j
      continue
    }

    // Identifiers, dotted paths, keywords, or word operators
    if (/[a-zA-Z_]/.test(ch)) {
      let j = i + 1
      while (j < input.length && /[a-zA-Z0-9_.]/.test(input[j]!)) {
        j += 1
      }
      const word = input.slice(i, j)
      const lower = word.toLowerCase()
      if (lower === 'true') {
        tokens.push({ type: 'boolean', value: true })
      } else if (lower === 'false') {
        tokens.push({ type: 'boolean', value: false })
      } else if (lower === 'null' || lower === 'undefined') {
        tokens.push({ type: 'null', value: null })
      } else if (lower === 'and') {
        tokens.push({ type: 'op', value: '&&' })
      } else if (lower === 'or') {
        tokens.push({ type: 'op', value: '||' })
      } else if (lower === 'contains') {
        tokens.push({ type: 'op', value: 'contains' })
      } else {
        tokens.push({ type: 'ident', value: word })
      }
      i = j
      continue
    }

    throw new Error(`Unexpected character "${ch}" at position ${i}`)
  }

  return tokens
}

function lookupPath(source: Record<string, unknown>, path: string): unknown {
  const parts = path.split('.').filter(Boolean)
  let current: unknown = source
  for (const part of parts) {
    if (!isPlainObject(current) || !(part in current)) {
      return undefined
    }
    current = current[part]
  }
  return current
}

const COMPARISON_OPS = new Set(['==', '===', '!=', '!==', '>', '>=', '<', '<=', 'contains'])

function evaluateComparison(op: string, left: unknown, right: unknown): boolean {
  switch (op) {
    case '===':
      return left === right
    case '!==':
      return left !== right
    case '==':
      // eslint-disable-next-line eqeqeq
      return left == right
    case '!=':
      // eslint-disable-next-line eqeqeq
      return left != right
    case '>':
      return typeof left === 'number' && typeof right === 'number' && left > right
    case '>=':
      return typeof left === 'number' && typeof right === 'number' && left >= right
    case '<':
      return typeof left === 'number' && typeof right === 'number' && left < right
    case '<=':
      return typeof left === 'number' && typeof right === 'number' && left <= right
    case 'contains':
      if (typeof left === 'string' && typeof right === 'string') {
        return left.toLowerCase().includes(right.toLowerCase())
      }
      if (Array.isArray(left)) {
        return left.includes(right)
      }
      return false
    default:
      return false
  }
}

/**
 * Safely parses and evaluates a boolean expression over workflow state without eval/Function.
 * When called with `dryRunValidateOnly = true`, validates syntax without evaluating against input.
 */
export function evaluateConditionExpression(
  expression: string,
  input: Record<string, unknown>,
  dryRunValidateOnly = false,
): boolean {
  const tokens = tokenizeCondition(expression)
  if (tokens.length === 0) {
    throw new Error('Condition expression cannot be empty')
  }

  let pos = 0

  const peekOp = (): string | null => {
    const tok = tokens[pos]
    return tok?.type === 'op' ? tok.value : null
  }

  const parseOr = (): unknown => {
    let left = parseAnd()
    while (peekOp() === '||') {
      pos += 1
      const right = parseAnd()
      if (!dryRunValidateOnly) {
        left = Boolean(left) || Boolean(right)
      }
    }
    return dryRunValidateOnly ? true : left
  }

  const parseAnd = (): unknown => {
    let left = parseUnary()
    while (peekOp() === '&&') {
      pos += 1
      const right = parseUnary()
      if (!dryRunValidateOnly) {
        left = Boolean(left) && Boolean(right)
      }
    }
    return left
  }

  const parseUnary = (): unknown => {
    if (peekOp() === '!') {
      pos += 1
      const inner = parseUnary()
      return !Boolean(inner)
    }
    return parseComparison()
  }

  const parseComparison = (): unknown => {
    const left = parsePrimary()
    const op = peekOp()
    if (op && COMPARISON_OPS.has(op)) {
      pos += 1
      const right = parsePrimary()
      return dryRunValidateOnly ? true : evaluateComparison(op, left, right)
    }
    return left
  }

  const parsePrimary = (): unknown => {
    const token = tokens[pos]
    if (!token) {
      throw new Error('Unexpected end of condition expression')
    }
    if (token.type === 'lparen') {
      pos += 1
      const value = parseOr()
      if (tokens[pos]?.type !== 'rparen') {
        throw new Error('Missing closing parenthesis ")"')
      }
      pos += 1
      return value
    }
    if (
      token.type === 'number' ||
      token.type === 'string' ||
      token.type === 'boolean' ||
      token.type === 'null'
    ) {
      pos += 1
      return token.value
    }
    if (token.type === 'ident') {
      pos += 1
      return dryRunValidateOnly ? undefined : lookupPath(input, token.value)
    }
    throw new Error(`Unexpected token in condition expression`)
  }

  const result = parseOr()
  if (pos < tokens.length) {
    throw new Error('Unexpected trailing token in condition expression')
  }
  return Boolean(result)
}

@Injectable()
export class ConditionNodeExecutor implements NodeExecutor<ConditionNodeConfig> {
  readonly descriptor: NodeTypeDescriptor = {
    type: 'condition',
    version: 1,
    label: 'Condition',
    category: 'logic',
    icon: 'git-branch',
    outputs: ['yes', 'no'],
    config_schema: {
      required: ['expression'],
      properties: {
        expression: {
          type: 'string',
          default: '',
          description: 'Boolean expression over workflow state',
        },
      },
    },
  }

  validateConfig(config: unknown): ConditionNodeConfig {
    if (!isPlainObject(config)) {
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, 'Condition config must be an object')
    }
    if (typeof config.expression !== 'string' || config.expression.trim().length === 0) {
      throw new HttpDetailException(
        HttpStatus.BAD_REQUEST,
        'Condition config "expression" is required',
      )
    }
    const expression = config.expression.trim()
    try {
      evaluateConditionExpression(expression, {}, true)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid condition expression'
      throw new HttpDetailException(HttpStatus.BAD_REQUEST, message)
    }
    return { expression }
  }

  async execute(
    config: ConditionNodeConfig,
    ctx: NodeExecutionContext,
  ): Promise<NodeExecutionResult> {
    const validated = this.validateConfig(config)
    const input = isPlainObject(ctx.input) ? ctx.input : {}
    const matched = evaluateConditionExpression(validated.expression, input)
    const branch = matched ? 'yes' : 'no'

    return {
      output: {
        result: matched,
        branch,
        expression: validated.expression,
      },
      outputHandle: branch,
      status: 'completed',
    }
  }
}
