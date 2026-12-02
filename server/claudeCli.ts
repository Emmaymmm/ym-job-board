// Runs text-only inference through the official Claude Code CLI (`claude -p`), signed in
// with the user's Claude plan, so Career Copilot needs no API key. All built-in tools,
// MCP servers, settings, CLAUDE.md, skills and plugins are switched off for each run.
// API-key and cloud-provider auth are refused so a run is never billed per token.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export type CliErrorCode = 'cli_missing' | 'not_logged_in' | 'api_key_auth' | 'rate_limit' | 'timeout' | 'bad_output' | 'cli_error'

const STATUS: Record<CliErrorCode, number> = { cli_missing: 503, not_logged_in: 401, api_key_auth: 403, rate_limit: 429, timeout: 504, bad_output: 502, cli_error: 502 }

export class CliError extends Error {
  code: CliErrorCode
  status: number
  constructor(code: CliErrorCode, message: string) {
    super(message)
    this.code = code
    this.status = STATUS[code]
  }
}

export interface CliOptions {
  /** CLI executable; tests point this at a fake. */
  bin?: string
  timeoutMs?: number
  model?: string
}

export interface CliResult {
  text: string
  structured: unknown
  model: string
  durationMs: number
}

/** Credentials that would switch the CLI to per-token billing never reach the child process. */
const STRIPPED_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY']

function childEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  for (const k of STRIPPED_ENV) delete env[k]
  return env
}

/** An empty working directory, so no project CLAUDE.md or settings are picked up. */
function workDir(): string {
  const dir = join(tmpdir(), 'ym-career-copilot')
  mkdirSync(dir, { recursive: true })
  return dir
}

const LOCKED_DOWN = [
  '--tools', '',
  '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
  '--setting-sources', '',
  '--safe-mode',
  '--disable-slash-commands',
  '--no-chrome',
  '--no-session-persistence',
]

function exec(bin: string, args: string[], input: string, timeoutMs: number): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    let child
    try {
      child = spawn(bin, args, { cwd: workDir(), env: childEnv(), stdio: ['pipe', 'pipe', 'pipe'] })
    } catch (e) {
      return reject(e)
    }
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGTERM')
    }, timeoutMs)
    child.stdout.on('data', (d) => (stdout += d))
    child.stderr.on('data', (d) => (stderr += d))
    child.on('error', (e: NodeJS.ErrnoException) => {
      clearTimeout(timer)
      reject(e.code === 'ENOENT' ? new CliError('cli_missing', 'Claude Code CLI not found. Install it and sign in with your Claude plan (`claude`, then /login).') : e)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (timedOut) return reject(new CliError('timeout', 'Claude took too long to answer. Your input is kept — try again.'))
      resolve({ code, stdout, stderr })
    })
    child.stdin.end(input)
  })
}

function classify(message: string): CliError {
  if (/not logged in|\/login|log in|login required|oauth|authenticat|invalid api key|credential/i.test(message))
    return new CliError('not_logged_in', 'Claude Code is not signed in on this computer. Run `claude` in a terminal and use /login with your Claude plan.')
  if (/usage limit|rate.?limit|limit reached|too many requests|\b429\b|overloaded|quota/i.test(message)) return new CliError('rate_limit', 'Your Claude plan limit is reached for now. Try again later.')
  return new CliError('cli_error', `Claude Code returned an error: ${message.slice(0, 300)}`)
}

export interface AuthInfo {
  loggedIn: boolean
  authMethod: string
  apiProvider: string
  cliVersion: string
}

/** What the CLI says about its sign-in (never the token itself). */
export async function authStatus(opts: CliOptions = {}): Promise<AuthInfo> {
  const bin = opts.bin ?? process.env.COPILOT_CLAUDE_BIN ?? 'claude'
  const [auth, version] = await Promise.all([exec(bin, ['auth', 'status'], '', 20000), exec(bin, ['--version'], '', 20000)])
  let parsed: Record<string, unknown> = {}
  try {
    parsed = JSON.parse(auth.stdout)
  } catch {
    // Older CLIs print text; treat as unknown sign-in state.
  }
  return {
    loggedIn: parsed.loggedIn === true,
    authMethod: typeof parsed.authMethod === 'string' ? parsed.authMethod : 'unknown',
    apiProvider: typeof parsed.apiProvider === 'string' ? parsed.apiProvider : 'unknown',
    cliVersion: version.stdout.trim().split(/\s/)[0] ?? '',
  }
}

/** Subscription sign-in only: first-party OAuth. API keys and Bedrock/Vertex/Foundry are refused. */
export function assertSubscription(a: AuthInfo): void {
  if (!a.loggedIn) throw new CliError('not_logged_in', 'Claude Code is not signed in on this computer. Run `claude` in a terminal and use /login with your Claude plan.')
  if (/api.?key/i.test(a.authMethod) || a.apiProvider !== 'firstParty')
    throw new CliError('api_key_auth', `Claude Code is using ${a.authMethod} / ${a.apiProvider}, which bills per token. Career Copilot only runs on a Claude plan sign-in (/login).`)
}

/**
 * One text-only request. With `jsonSchema`, the CLI validates structured output against it
 * and the result is returned in `structured`; otherwise `text` holds the reply.
 */
export async function runClaude(req: { system: string; prompt: string; jsonSchema?: object }, opts: CliOptions = {}): Promise<CliResult> {
  const bin = opts.bin ?? process.env.COPILOT_CLAUDE_BIN ?? 'claude'
  const model = opts.model ?? process.env.COPILOT_CLAUDE_MODEL
  const args = ['-p', '--output-format', 'json', ...LOCKED_DOWN, '--system-prompt', req.system]
  if (model) args.push('--model', model)
  if (req.jsonSchema) args.push('--json-schema', JSON.stringify(req.jsonSchema))

  const started = Date.now()
  const { code, stdout, stderr } = await exec(bin, args, req.prompt, opts.timeoutMs ?? 180000)
  let out: Record<string, unknown>
  try {
    out = JSON.parse(stdout)
  } catch {
    throw code === 0 ? new CliError('bad_output', 'Claude Code returned output that could not be read.') : classify(stderr || stdout || `exit code ${code}`)
  }
  if (out.is_error === true || out.subtype !== 'success') throw classify(String(out.result ?? out.subtype ?? stderr))

  const usage = out.modelUsage && typeof out.modelUsage === 'object' ? Object.keys(out.modelUsage) : []
  return {
    text: typeof out.result === 'string' ? out.result : '',
    structured: out.structured_output,
    model: usage[0] ?? model ?? 'claude (CLI default)',
    durationMs: Date.now() - started,
  }
}
