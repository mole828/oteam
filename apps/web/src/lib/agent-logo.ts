/**
 * Shared provider logo resolution for built-in and custom ACP agents, reusing
 * the brand assets already bundled under `/brand/providers/`.
 */
export function getAgentLogo(agent: {
  slug?: string;
  presetId?: string | null;
  adapter?: string;
}): string | null {
  const key = (agent.presetId ?? agent.slug ?? '').toLowerCase();
  if (key === 'agy' || key.startsWith('gemini')) {
    return '/brand/providers/gemini.png';
  }
  if (key.startsWith('claude')) {
    return '/brand/providers/anthropic.png';
  }
  if (key.startsWith('codex')) {
    return '/brand/providers/openai.png';
  }
  if (agent.adapter === 'acp' || agent.presetId === null) {
    return '/brand/providers/custom-provider.svg';
  }
  return null;
}

/** Window event fired whenever agents are created, updated, toggled, or deleted. */
export const AGENTS_UPDATED_EVENT = 'oteam:agents-updated';

export function notifyAgentsUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(AGENTS_UPDATED_EVENT));
}
