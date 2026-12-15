import type { AcpAuthScope, AcpPresetId } from '@oteam/shared';

export interface AcpPresetDefinition {
  presetId: AcpPresetId;
  agentSlug: string;
  name: string;
  description: string;
  /** Primary CLI binary to invoke for ACP. */
  command: string;
  /** Arguments passed to `command` when starting ACP stdio server. */
  args: string[];
  /** Fallback command/args when the primary binary is not installed globally (e.g. npx bridge). */
  fallbackCommand?: string;
  fallbackArgs?: string[];
  /** CLI binary used for interactive login & auth status detection. */
  authBinary: string;
  /** Command arguments to check auth status (exit code 0 = authenticated). */
  statusArgs?: string[];
  /** Command arguments to launch interactive / external login flow. */
  loginArgs: string[];
  /** Human-readable login command hint for terminal fallback. */
  loginHint: string;
  /** Human-readable install hint when the CLI is not present. */
  installHint: string;
  /** Relative paths inside HOME that indicate cached credentials when no status subcommand exists. */
  credentialPaths?: string[];
}

export const ACP_PRESETS: Record<AcpPresetId, AcpPresetDefinition> = {
  agy: {
    presetId: 'agy',
    agentSlug: 'agy',
    name: 'Antigravity (agy)',
    description: 'Antigravity CLI coding agent via native ACP stdio server.',
    command: 'agy',
    args: ['acp'],
    authBinary: 'agy',
    statusArgs: ['login', '--status'],
    loginArgs: ['login', '--no-browser'],
    loginHint: 'agy login',
    installHint: 'Install Antigravity CLI (agy) and ensure `agy` is in PATH.',
    credentialPaths: ['.gemini/oauth_creds.json', '.antigravity'],
  },
  claude: {
    presetId: 'claude',
    agentSlug: 'claude-acp',
    name: 'Claude Code (ACP)',
    description: 'Anthropic Claude Code subscription agent via ACP bridge.',
    command: 'claude-agent-acp',
    args: [],
    fallbackCommand: 'npx',
    fallbackArgs: ['-y', '@agentclientprotocol/claude-agent-acp'],
    authBinary: 'claude',
    statusArgs: ['auth', 'status'],
    loginArgs: ['auth', 'login'],
    loginHint: 'claude auth login',
    installHint: 'npm i -g @anthropic-ai/claude-code @agentclientprotocol/claude-agent-acp',
    credentialPaths: ['.claude.json', '.claude/.credentials.json'],
  },
  codex: {
    presetId: 'codex',
    agentSlug: 'codex-acp',
    name: 'Codex (ACP)',
    description: 'OpenAI Codex subscription agent via ACP bridge.',
    command: 'codex-acp',
    args: [],
    fallbackCommand: 'npx',
    fallbackArgs: ['-y', '@agentclientprotocol/codex-acp'],
    authBinary: 'codex',
    statusArgs: ['login', 'status'],
    loginArgs: ['login'],
    loginHint: 'codex login',
    installHint: 'npm i -g @openai/codex @agentclientprotocol/codex-acp',
    credentialPaths: ['.codex/auth.json'],
  },
};

export const ACP_PRESET_LIST: AcpPresetDefinition[] = [
  ACP_PRESETS.agy,
  ACP_PRESETS.claude,
  ACP_PRESETS.codex,
];

export const ALLOWED_ACP_COMMANDS = new Set<string>([
  'agy',
  'claude-agent-acp',
  'codex-acp',
  'opencode',
  'goose',
  'qwen',
  'kiro-cli',
  'copilot',
  'npx',
]);

export function isAcpPresetId(value: unknown): value is AcpPresetId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(ACP_PRESETS, value);
}

export function normalizeAcpAuthScope(value: unknown): AcpAuthScope {
  return value === 'user' ? 'user' : 'host';
}
