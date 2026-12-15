'use client';

import { Check, ChevronDown, Loader2, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AcpModelsResponse, Agent } from '@oteam/shared';
import { OteamMark } from '@/components/brand/oteam-mark';
import type { ModelOptionGroup } from '@/components/chat/model-picker';
import { getAgentLogo } from '@/lib/agent-logo';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

interface VariantOption {
  value: string;
  level: string;
  rawName: string;
}

interface BaseModelEntry {
  key: string;
  baseName: string;
  agentId: string;
  agentSlug: string;
  providerLabel: string;
  logo?: string;
  variants: VariantOption[];
}

interface AgentModelPickerProps {
  agents: Agent[];
  agentId: string;
  onSelectAgent: (agentId: string) => void;
  piModelGroups: ModelOptionGroup[];
  piModelKey: string;
  onSelectPiModel: (value: string) => void;
  acpModelsByAgent: Record<string, AcpModelsResponse | undefined>;
  acpModelByAgent: Record<string, string | undefined>;
  onSelectAcpModel: (agentId: string, value: string) => void;
  disabled?: boolean;
}

const THINKING_LEVEL_REGEX = /\s*\((Minimal|Low|Medium|High|XHigh|Extra|Max)\)\s*$/i;
const LEVEL_ORDER = ['minimal', 'low', 'medium', 'high', 'xhigh', 'extra', 'max'];

function splitThinkingLevel(name: string): { baseName: string; level: string | null } {
  const match = THINKING_LEVEL_REGEX.exec(name.trim());
  if (!match) return { baseName: name.trim(), level: null };
  return {
    baseName: name.slice(0, match.index).trim(),
    level: match[1],
  };
}

function levelRank(level: string): number {
  const idx = LEVEL_ORDER.indexOf(level.toLowerCase());
  return idx === -1 ? 99 : idx;
}

function AgentBrandIcon({ agent, size = 'md' }: { agent: Agent; size?: 'sm' | 'md' }) {
  const logo = getAgentLogo(agent);
  const cls = size === 'sm' ? 'size-3.5' : 'size-4';
  if (logo) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img src={logo} alt="" className={cn(cls, 'shrink-0 rounded-sm object-contain')} />
    );
  }
  return <OteamMark className={cn(cls, 'shrink-0')} />;
}

function AgentRailBadge({ agent, active }: { agent: Agent; active: boolean }) {
  return (
    <span
      className={cn(
        'grid size-7 place-items-center rounded-lg transition-opacity',
        active ? 'opacity-100' : 'opacity-65 group-hover:opacity-100',
      )}
    >
      <AgentBrandIcon agent={agent} size="md" />
    </span>
  );
}

/**
 * Unified 3-column Agent + Model + Thinking Level popover for the chat composer.
 * Left rail switches between Pi and ACP agents; middle column searches/picks the
 * base model; right column picks Thinking Level when the model exposes variants.
 */
export function AgentModelPicker({
  agents,
  agentId,
  onSelectAgent,
  piModelGroups,
  piModelKey,
  onSelectPiModel,
  acpModelsByAgent,
  acpModelByAgent,
  onSelectAcpModel,
  disabled,
}: AgentModelPickerProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [viewedAgentId, setViewedAgentId] = useState(agentId);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (agentId) setViewedAgentId(agentId);
  }, [agentId]);

  useEffect(() => {
    if (!open) return undefined;
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20);
    const onPointerDown = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeAgent = agents.find((a) => a.id === agentId) ?? agents[0];
  const viewedAgent = agents.find((a) => a.id === viewedAgentId) ?? activeAgent;

  const entries = useMemo<BaseModelEntry[]>(() => {
    if (!viewedAgent) return [];
    const grouped = new Map<string, BaseModelEntry>();

    const pushModel = (
      value: string,
      name: string,
      providerLabel: string,
      logo?: string,
    ) => {
      const { baseName, level } = splitThinkingLevel(name);
      const groupKey = `${viewedAgent.id}::${providerLabel}::${baseName}`;
      const existing = grouped.get(groupKey);
      const variant: VariantOption = {
        value,
        level: level ?? '',
        rawName: name,
      };
      if (existing) {
        existing.variants.push(variant);
      } else {
        grouped.set(groupKey, {
          key: groupKey,
          baseName,
          agentId: viewedAgent.id,
          agentSlug: viewedAgent.slug,
          providerLabel,
          logo,
          variants: [variant],
        });
      }
    };

    if (viewedAgent.adapter === 'acp') {
      const acpData = acpModelsByAgent[viewedAgent.id];
      const logo = getAgentLogo(viewedAgent) ?? undefined;
      for (const m of acpData?.models ?? []) {
        if (m.thoughtConfigId && m.thoughtLevels && m.thoughtLevels.length > 0) {
          const groupKey = `${viewedAgent.id}::${viewedAgent.name}::${m.modelId}`;
          grouped.set(groupKey, {
            key: groupKey,
            baseName: m.name,
            agentId: viewedAgent.id,
            agentSlug: viewedAgent.slug,
            providerLabel: viewedAgent.name,
            logo,
            variants: m.thoughtLevels.map((lvl) => ({
              value: `acp:${viewedAgent.slug}/${m.modelId}::${m.thoughtConfigId}=${lvl.value}`,
              level: lvl.name,
              rawName: `${m.name} (${lvl.name})`,
            })),
          });
        } else {
          pushModel(`acp:${viewedAgent.slug}/${m.modelId}`, m.name, viewedAgent.name, logo);
        }
      }
    } else {
      for (const group of piModelGroups) {
        for (const m of group.models) {
          pushModel(`${group.key}/${m.id}`, m.name, group.name, group.logo);
        }
      }
    }

    const result = Array.from(grouped.values());
    for (const entry of result) {
      entry.variants.sort((a, b) => levelRank(a.level) - levelRank(b.level));
    }
    return result;
  }, [viewedAgent, acpModelsByAgent, piModelGroups]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) =>
        e.baseName.toLowerCase().includes(q) ||
        e.providerLabel.toLowerCase().includes(q),
    );
  }, [entries, query]);

  const activeValueForViewed = viewedAgent
    ? viewedAgent.adapter === 'acp'
      ? (acpModelByAgent[viewedAgent.id] ?? '')
      : piModelKey
    : '';

  const selectedEntry = useMemo(() => {
    if (entries.length === 0) return null;
    return (
      entries.find((e) => e.variants.some((v) => v.value === activeValueForViewed)) ??
      entries[0]
    );
  }, [entries, activeValueForViewed]);

  const hasThinkingLevels = Boolean(
    selectedEntry &&
      selectedEntry.variants.length > 1 &&
      selectedEntry.variants.some((v) => v.level !== ''),
  );

  // Trigger button label (concise: e.g. "Gemini 4 Neon · High" or "Antigravity (agy)")
  const triggerLabel = useMemo(() => {
    if (!activeAgent) return t('chat.selectAgent');
    if (activeAgent.adapter === 'acp') {
      const currentVal = acpModelByAgent[activeAgent.id] ?? '';
      const acpList = acpModelsByAgent[activeAgent.id]?.models ?? [];
      for (const m of acpList) {
        const basePrefix = `acp:${activeAgent.slug}/${m.modelId}`;
        if (currentVal === basePrefix) {
          const { baseName, level } = splitThinkingLevel(m.name);
          return level ? `${baseName} · ${level}` : baseName;
        }
        if (m.thoughtConfigId && m.thoughtLevels && currentVal.startsWith(`${basePrefix}::`)) {
          const lvl = m.thoughtLevels.find(
            (opt) => `${basePrefix}::${m.thoughtConfigId}=${opt.value}` === currentVal,
          );
          if (lvl) return `${m.name} · ${lvl.name}`;
        }
      }
      return activeAgent.name;
    }
    for (const g of piModelGroups) {
      for (const m of g.models) {
        if (`${g.key}/${m.id}` === piModelKey) {
          return m.name;
        }
      }
    }
    return activeAgent.name;
  }, [activeAgent, acpModelByAgent, acpModelsByAgent, piModelGroups, piModelKey, t]);

  const handleSelectEntry = (entry: BaseModelEntry) => {
    if (entry.agentId !== agentId) {
      onSelectAgent(entry.agentId);
    }
    const currentVariant = selectedEntry?.variants.find(
      (v) => v.value === activeValueForViewed,
    );
    const matchingLevel = currentVariant?.level
      ? entry.variants.find(
          (v) => v.level.toLowerCase() === currentVariant.level.toLowerCase(),
        )
      : undefined;
    const chosen = matchingLevel ?? entry.variants[0];
    if (!chosen) return;

    const targetAgent = agents.find((a) => a.id === entry.agentId);
    if (targetAgent?.adapter === 'acp') {
      onSelectAcpModel(entry.agentId, chosen.value);
    } else {
      onSelectPiModel(chosen.value);
    }
    if (entry.variants.length <= 1) {
      setOpen(false);
    }
  };

  const handleSelectVariant = (entry: BaseModelEntry, variant: VariantOption) => {
    if (entry.agentId !== agentId) {
      onSelectAgent(entry.agentId);
    }
    const targetAgent = agents.find((a) => a.id === entry.agentId);
    if (targetAgent?.adapter === 'acp') {
      onSelectAcpModel(entry.agentId, variant.value);
    } else {
      onSelectPiModel(variant.value);
    }
    setOpen(false);
  };

  const isLoadingAcpModels =
    viewedAgent?.adapter === 'acp' && acpModelsByAgent[viewedAgent.id] === undefined;

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-7 max-w-[200px] min-w-0 cursor-pointer items-center gap-1.5 rounded-full bg-muted/60 px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-default disabled:opacity-50"
      >
        {activeAgent ? <AgentBrandIcon agent={activeAgent} size="sm" /> : null}
        <span className="truncate">{triggerLabel}</span>
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
      </button>

      {open ? (
        <div
          role="menu"
          className={cn(
            'absolute bottom-full right-0 z-50 mb-2 flex overflow-hidden rounded-2xl border border-border/80 bg-popover text-popover-foreground shadow-xl backdrop-blur-xl',
            hasThinkingLevels ? 'w-[min(430px,calc(100vw-2rem))]' : 'w-[min(290px,calc(100vw-2rem))]',
          )}
        >
          {/* Left rail: Agent / Provider icons */}
          {agents.length > 1 ? (
            <div className="flex w-11 shrink-0 flex-col items-center gap-1.5 border-r border-border/60 bg-muted/30 py-2.5">
              {agents.map((agent) => {
                const isViewed = viewedAgent?.id === agent.id;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    title={agent.name}
                    onClick={() => {
                      setViewedAgentId(agent.id);
                      setQuery('');
                      onSelectAgent(agent.id);
                    }}
                    className={cn(
                      'group relative flex w-full cursor-pointer items-center justify-center py-0.5 transition-colors',
                      isViewed && 'before:absolute before:right-0 before:h-5 before:w-0.5 before:rounded-l-full before:bg-primary',
                    )}
                  >
                    <AgentRailBadge agent={agent} active={isViewed} />
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Middle column: Search + Base Models */}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('chat.searchModels')}
                className="w-full min-w-0 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
              />
            </div>

            <div className="max-h-64 overflow-y-auto p-1.5">
              {isLoadingAcpModels ? (
                <div className="flex items-center gap-2 px-2.5 py-4 text-xs text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  <span>{t('chat.acpLoadingModels')}</span>
                </div>
              ) : filteredEntries.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (viewedAgent) onSelectAgent(viewedAgent.id);
                    setOpen(false);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <span className="truncate">
                    {viewedAgent?.adapter === 'acp'
                      ? `${viewedAgent.name} (${t('chat.acpExternalModel')})`
                      : t('chat.noModels')}
                  </span>
                  {viewedAgent?.id === agentId ? (
                    <Check className="size-3.5 shrink-0 text-primary" />
                  ) : null}
                </button>
              ) : (
                filteredEntries.map((entry) => {
                  const isCurrentModel =
                    entry.agentId === agentId &&
                    entry.variants.some((v) => v.value === activeValueForViewed);
                  const isSelected = selectedEntry?.key === entry.key;
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      onClick={() => handleSelectEntry(entry)}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                        isSelected
                          ? 'bg-accent text-foreground'
                          : 'text-foreground/85 hover:bg-accent/60',
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {entry.logo ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={entry.logo}
                            alt=""
                            className="size-3.5 shrink-0 rounded-sm object-contain"
                          />
                        ) : null}
                        <span className="truncate font-medium">{entry.baseName}</span>
                      </div>
                      {isCurrentModel ? (
                        <Check className="size-3.5 shrink-0 text-primary" />
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right column: Thinking Level */}
          {hasThinkingLevels && selectedEntry ? (
            <div className="flex w-[144px] shrink-0 flex-col border-l border-border/60 bg-muted/15">
              <div className="flex items-center justify-between gap-1 border-b border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
                <span className="truncate font-medium">{t('chat.thinkingLevel')}</span>
              </div>
              <div className="flex flex-1 flex-col gap-0.5 p-1.5">
                {selectedEntry.variants.map((variant) => {
                  const isCurrentVariant =
                    selectedEntry.agentId === agentId &&
                    variant.value === activeValueForViewed;
                  return (
                    <button
                      key={variant.value}
                      type="button"
                      onClick={() => handleSelectVariant(selectedEntry, variant)}
                      className={cn(
                        'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors',
                        isCurrentVariant
                          ? 'bg-accent font-medium text-foreground'
                          : 'text-foreground/80 hover:bg-accent/60',
                      )}
                    >
                      <span className="truncate">{variant.level || 'Default'}</span>
                      {isCurrentVariant ? (
                        <Check className="size-3.5 shrink-0 text-primary" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
