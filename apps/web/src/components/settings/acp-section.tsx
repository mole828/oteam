'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AcpAuthScope,
  AcpLoginSession,
  AcpModelOption,
  AcpPresetStatus,
  User,
} from '@oteam/shared';
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getAgentLogo, notifyAgentsUpdated } from '@/lib/agent-logo';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';
import { cn } from '@/lib/utils';

export function AcpIcon({ className }: { className?: string }) {
  return <Plug className={className} />;
}

function ProviderLogo({ item }: { item: Pick<AcpPresetStatus, 'agentSlug' | 'presetId'> }) {
  const logo = getAgentLogo({
    slug: item.agentSlug,
    presetId: item.presetId,
    adapter: 'acp',
  });
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src={logo ?? '/brand/providers/custom-provider.svg'}
      alt=""
      className="size-4 shrink-0 rounded-sm object-contain"
    />
  );
}

function ToggleSwitch({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange();
      }}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-[#4176E6] dark:bg-[#5B8DEF]' : 'bg-muted-foreground/30',
      )}
    >
      <span
        className={cn(
          'inline-block size-3.5 rounded-full bg-white shadow-sm transition-transform',
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]',
        )}
      />
    </button>
  );
}

const THINKING_LEVEL_REGEX = /\s*\((Minimal|Low|Medium|High|XHigh|Extra|Max)\)\s*$/i;
const LEVEL_ORDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'extra', 'max'];

interface MergedModelGroup {
  key: string;
  baseName: string;
  modelIds: string[];
  levels: string[];
}

function groupDiscoveredModels(models: AcpModelOption[]): MergedModelGroup[] {
  const map = new Map<string, MergedModelGroup>();
  for (const m of models) {
    const match = THINKING_LEVEL_REGEX.exec(m.name.trim());
    const baseName = match ? m.name.slice(0, match.index).trim() : m.name.trim();
    const level = match ? match[1] : null;
    const key = match ? `base::${baseName}` : `id::${m.modelId}`;
    const existing = map.get(key);
    if (existing) {
      existing.modelIds.push(m.modelId);
      if (level && !existing.levels.includes(level)) {
        existing.levels.push(level);
      }
    } else {
      map.set(key, {
        key,
        baseName,
        modelIds: [m.modelId],
        levels: level ? [level] : [],
      });
    }
  }
  const result = Array.from(map.values());
  for (const g of result) {
    g.levels.sort((a, b) => {
      const ia = LEVEL_ORDER.indexOf(a.toLowerCase());
      const ib = LEVEL_ORDER.indexOf(b.toLowerCase());
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
    });
  }
  return result;
}

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `acp-${base || 'custom'}-${Date.now().toString(36).slice(-4)}`;
}

export function AcpSection({ user }: { user: User | null }) {
  const { t } = useI18n();
  const [statuses, setStatuses] = useState<AcpPresetStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [addingCustom, setAddingCustom] = useState(false);
  const [saving, setSaving] = useState(false);

  // Edit form state for selected provider
  const [editName, setEditName] = useState('');
  const [editCommand, setEditCommand] = useState('');
  const [editArgs, setEditArgs] = useState<string[]>([]);
  const [editScope, setEditScope] = useState<AcpAuthScope>('host');
  const [editAllowedModels, setEditAllowedModels] = useState<string[]>([]);
  const [discoveredModels, setDiscoveredModels] = useState<AcpModelOption[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  // New custom ACP form state
  const [newName, setNewName] = useState('');
  const [newCommand, setNewCommand] = useState('');
  const [newArgs, setNewArgs] = useState<string[]>(['--acp']);
  const [newScope, setNewScope] = useState<AcpAuthScope>('host');

  // External login session state
  const [loginSession, setLoginSession] = useState<AcpLoginSession | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatuses = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.acpStatus();
      setStatuses(list);
      setSelectedSlug((prev) =>
        prev && list.some((i) => i.agentSlug === prev) ? prev : (list[0]?.agentSlug ?? null),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t('settings.acp.loadFailed'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void loadStatuses();
  }, [loadStatuses]);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const selected = statuses.find((s) => s.agentSlug === selectedSlug) ?? statuses[0] ?? null;

  useEffect(() => {
    if (!selected) return;
    setEditName(selected.name);
    setEditCommand(selected.command);
    setEditArgs(selected.args.length > 0 ? [...selected.args] : []);
    setEditScope(selected.authScope);
    setEditAllowedModels(selected.allowedModels ? [...selected.allowedModels] : []);
    setDiscoveredModels([]);
  }, [selected]);

  const handleFetchModels = async (agentId: string) => {
    setLoadingModels(true);
    setError('');
    try {
      const res = await api.acpModels(agentId, true);
      setDiscoveredModels(res.models);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingModels(false);
    }
  };

  const toggleAllowedModelGroup = (modelIds: string[]) => {
    setEditAllowedModels((prev) => {
      const allSelected = modelIds.every((id) => prev.includes(id));
      if (allSelected) {
        const removeSet = new Set(modelIds);
        return prev.filter((id) => !removeSet.has(id));
      }
      return Array.from(new Set([...prev, ...modelIds]));
    });
  };

  const stopPolling = () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  const handleToggleEnabled = async (item: AcpPresetStatus) => {
    if (!item.agentId || !user?.isAdmin) return;
    setSaving(true);
    setError('');
    try {
      await api.updateAgent(item.agentId, { enabled: !item.enabled });
      await loadStatuses();
      notifyAgentsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSelected = async () => {
    if (!selected?.agentId || !user?.isAdmin) return;
    setSaving(true);
    setError('');
    try {
      await api.updateAgent(selected.agentId, {
        name: editName.trim() || selected.name,
        config: {
          ...(selected.presetId ? { preset: selected.presetId } : {}),
          command: editCommand.trim(),
          args: editArgs.map((a) => a.trim()).filter(Boolean),
          allowedModels: editAllowedModels,
          authScope: editScope,
        },
      });
      await loadStatuses();
      notifyAgentsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCustom = async (item: AcpPresetStatus) => {
    if (!item.custom || !item.agentId || !user?.isAdmin) return;
    setSaving(true);
    setError('');
    try {
      await api.deleteAgent(item.agentId);
      setSelectedSlug(null);
      await loadStatuses();
      notifyAgentsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateCustom = async () => {
    if (!user?.isAdmin) return;
    const name = newName.trim();
    const command = newCommand.trim();
    if (!name || !command) {
      setError(t('settings.acp.customRequired'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const created = await api.createAgent({
        slug: slugifyName(name),
        name,
        description: `${name} (ACP)`,
        adapter: 'acp',
        enabled: true,
        config: {
          command,
          args: newArgs.map((a) => a.trim()).filter(Boolean),
          authScope: newScope,
        },
      });
      setAddingCustom(false);
      setNewName('');
      setNewCommand('');
      setNewArgs(['--acp']);
      setNewScope('host');
      await loadStatuses();
      setSelectedSlug(created.slug);
      notifyAgentsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleStartLogin = async (item: AcpPresetStatus) => {
    if (!item.presetId) return;
    stopPolling();
    setError('');
    const scope: AcpAuthScope = user?.isAdmin ? item.authScope : 'user';
    try {
      const session = await api.startAcpLogin(item.presetId, scope);
      setLoginSession(session);
      if (session.status === 'pending') {
        pollRef.current = setInterval(async () => {
          try {
            const latest = await api.getAcpLogin(session.sessionId);
            setLoginSession(latest);
            if (latest.status !== 'pending') {
              stopPolling();
              if (latest.status === 'completed') {
                void loadStatuses();
              }
            }
          } catch {
            stopPolling();
          }
        }, 1500);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancelLogin = async () => {
    if (!loginSession) return;
    stopPolling();
    try {
      await api.cancelAcpLogin(loginSession.sessionId);
    } catch {
      // ignore
    }
    setLoginSession(null);
  };

  const statusSubtitle = (item: AcpPresetStatus) => {
    if (!item.enabled) return t('settings.models.statusDisabled');
    if (item.readiness === 'ready') return t('settings.acp.ready');
    if (item.readiness === 'unauthenticated') return t('settings.acp.unauthenticated');
    return t('settings.acp.notInstalled');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-medium">{t('settings.acp')}</h2>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
              Beta
            </span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{t('settings.acp.hint')}</p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadStatuses()}
          disabled={loading}
          className="shrink-0 gap-1.5"
        >
          <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          {t('settings.acp.refresh')}
        </Button>
      </div>

      {error ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      {loading && statuses.length === 0 ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t('settings.acp.checking')}
        </div>
      ) : (
        <div className="grid grid-cols-1 overflow-hidden rounded-2xl border bg-card sm:grid-cols-[210px_1fr]">
          {/* Left provider list */}
          <div className="flex flex-col border-b sm:border-b-0 sm:border-r">
            <div className="flex-1 divide-y divide-border/40">
              {statuses.map((item) => {
                const isSelected = !addingCustom && selected?.agentSlug === item.agentSlug;
                return (
                  <div
                    key={item.agentSlug}
                    onClick={() => {
                      setAddingCustom(false);
                      setSelectedSlug(item.agentSlug);
                    }}
                    className={cn(
                      'flex cursor-pointer items-center justify-between gap-2 px-3 py-2.5 transition-colors',
                      isSelected ? 'bg-accent/80' : 'hover:bg-accent/40',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ProviderLogo item={item} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium">{item.name}</div>
                        <div className="truncate text-[11px] text-muted-foreground">
                          {statusSubtitle(item)}
                        </div>
                      </div>
                    </div>
                    {user?.isAdmin && item.agentId ? (
                      <ToggleSwitch
                        checked={item.enabled}
                        disabled={saving}
                        onChange={() => void handleToggleEnabled(item)}
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>

            {user?.isAdmin ? (
              <button
                type="button"
                onClick={() => {
                  setAddingCustom(true);
                  setError('');
                }}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2 border-t px-3 py-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground',
                  addingCustom && 'bg-accent/80 text-foreground',
                )}
              >
                <Plus className="size-3.5" />
                {t('settings.acp.addCustom')}
              </button>
            ) : null}
          </div>

          {/* Right detail / add form pane */}
          <div className="p-4 space-y-4">
            {addingCustom ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-medium">{t('settings.acp.addCustom')}</h3>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setAddingCustom(false)}
                  >
                    {t('settings.acp.cancel')}
                  </Button>
                </div>

                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">{t('settings.acp.displayName')}</span>
                    <Input
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="QoderCN / OpenCode"
                      className="h-8 text-xs"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs text-muted-foreground">{t('settings.acp.executable')}</span>
                    <Input
                      value={newCommand}
                      onChange={(e) => setNewCommand(e.target.value)}
                      placeholder="qodercn"
                      className="h-8 font-mono text-xs"
                    />
                  </label>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground">{t('settings.acp.args')}</span>
                      <button
                        type="button"
                        onClick={() => setNewArgs((prev) => [...prev, ''])}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] hover:bg-accent"
                      >
                        <Plus className="size-3" />
                        {t('settings.acp.addArg')}
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {newArgs.map((arg, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <Input
                            value={arg}
                            onChange={(e) =>
                              setNewArgs((prev) =>
                                prev.map((v, i) => (i === idx ? e.target.value : v)),
                              )
                            }
                            placeholder="--acp"
                            className="h-8 font-mono text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setNewArgs((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <span className="text-muted-foreground">{t('settings.acp.authScope')}</span>
                    <select
                      value={newScope}
                      onChange={(e) => setNewScope(e.target.value as AcpAuthScope)}
                      className="rounded-md border bg-background px-2 py-1 text-xs"
                    >
                      <option value="host">{t('settings.acp.scopeHost')}</option>
                      <option value="user">{t('settings.acp.scopeUser')}</option>
                    </select>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={saving}
                    onClick={() => void handleCreateCustom()}
                  >
                    {t('settings.acp.create')}
                  </Button>
                </div>
              </div>
            ) : selected ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2 border-b pb-3">
                  <div className="flex items-center gap-2">
                    <ProviderLogo item={selected} />
                    <span className="text-sm font-medium">{selected.name}</span>
                  </div>
                  {selected.custom && user?.isAdmin ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={saving}
                      onClick={() => void handleDeleteCustom(selected)}
                      className="h-7 px-2 text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  ) : null}
                </div>

                {/* Status & Account row */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/30 px-3 py-2.5 text-xs">
                  <div>
                    <div className="font-medium">{statusSubtitle(selected)}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-muted-foreground">
                      {selected.installed ? selected.loginCommand : selected.installHint}
                    </div>
                  </div>
                  {selected.presetId && selected.installed ? (
                    <Button
                      type="button"
                      size="sm"
                      variant={selected.authenticated ? 'outline' : 'default'}
                      onClick={() => void handleStartLogin(selected)}
                      disabled={loginSession?.status === 'pending'}
                    >
                      {selected.authenticated ? t('settings.acp.relogin') : t('settings.acp.login')}
                    </Button>
                  ) : null}
                </div>

                {/* Active external login panel */}
                {loginSession && loginSession.presetId === selected.presetId ? (
                  <div className="space-y-2.5 rounded-xl border bg-muted/20 p-3">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="flex items-center gap-1.5">
                        {loginSession.status === 'pending' ? (
                          <Loader2 className="size-3.5 animate-spin text-primary" />
                        ) : loginSession.status === 'completed' ? (
                          <CheckCircle2 className="size-3.5 text-emerald-500" />
                        ) : (
                          <XCircle className="size-3.5 text-destructive" />
                        )}
                        {t('settings.acp.loginTitle')}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCancelLogin()}
                        className="cursor-pointer text-muted-foreground hover:text-foreground"
                      >
                        {loginSession.status === 'pending'
                          ? t('settings.acp.cancel')
                          : t('settings.acp.close')}
                      </button>
                    </div>
                    {loginSession.authUrl ? (
                      <a
                        href={loginSession.authUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:opacity-90"
                      >
                        <ExternalLink className="size-3" />
                        {t('settings.acp.openAuthUrl')}
                      </a>
                    ) : null}
                    {loginSession.deviceCode ? (
                      <div className="text-xs">
                        <span className="text-muted-foreground">{t('settings.acp.deviceCode')}: </span>
                        <code className="rounded bg-background px-1.5 py-0.5 font-mono font-semibold">
                          {loginSession.deviceCode}
                        </code>
                      </div>
                    ) : null}
                    {loginSession.error ? (
                      <p className="text-xs text-destructive">{loginSession.error}</p>
                    ) : null}
                    {loginSession.output ? (
                      <pre className="max-h-32 overflow-auto rounded-lg bg-background/80 p-2 font-mono text-[11px] text-muted-foreground whitespace-pre-wrap break-all">
                        {loginSession.output}
                      </pre>
                    ) : null}
                  </div>
                ) : null}

                {/* Runtime configuration (admin editable) */}
                {user?.isAdmin && selected.agentId ? (
                  <div className="space-y-3 border-t pt-3">
                    <label className="block space-y-1">
                      <span className="text-xs text-muted-foreground">{t('settings.acp.displayName')}</span>
                      <Input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">{t('settings.acp.authScope')}</span>
                      <select
                        value={editScope}
                        onChange={(e) => setEditScope(e.target.value as AcpAuthScope)}
                        className="rounded-md border bg-background px-2 py-1 text-xs"
                      >
                        <option value="host">{t('settings.acp.scopeHost')}</option>
                        <option value="user">{t('settings.acp.scopeUser')}</option>
                      </select>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs text-muted-foreground">{t('settings.acp.executable')}</span>
                      <Input
                        value={editCommand}
                        onChange={(e) => setEditCommand(e.target.value)}
                        className="h-8 font-mono text-xs"
                      />
                    </label>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-muted-foreground">{t('settings.acp.args')}</span>
                        <button
                          type="button"
                          onClick={() => setEditArgs((prev) => [...prev, ''])}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] hover:bg-accent"
                        >
                          <Plus className="size-3" />
                          {t('settings.acp.addArg')}
                        </button>
                      </div>
                      <div className="space-y-1.5">
                        {editArgs.map((arg, idx) => (
                          <div key={idx} className="flex items-center gap-1.5">
                            <Input
                              value={arg}
                              onChange={(e) =>
                                setEditArgs((prev) =>
                                  prev.map((v, i) => (i === idx ? e.target.value : v)),
                                )
                              }
                              className="h-8 font-mono text-xs"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setEditArgs((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              <X className="size-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Allowed models allowlist */}
                    <div className="space-y-2 border-t pt-3">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-medium">{t('settings.acp.allowedModels')}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {t('settings.acp.allowedModelsHint')}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {editAllowedModels.length > 0 ? (
                            <button
                              type="button"
                              onClick={() => setEditAllowedModels([])}
                              className="shrink-0 cursor-pointer whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
                            >
                              {t('settings.acp.allowAllModels')}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={loadingModels || !selected.installed}
                            onClick={() => void handleFetchModels(selected.agentId!)}
                            className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] hover:bg-accent disabled:opacity-50"
                          >
                            {loadingModels ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <RefreshCw className="size-3" />
                            )}
                            {t('settings.acp.fetchModels')}
                          </button>
                        </div>
                      </div>

                      {discoveredModels.length > 0 ? (
                        <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border bg-muted/15 p-2">
                          {groupDiscoveredModels(discoveredModels).map((group) => {
                            const checked = group.modelIds.some((id) =>
                              editAllowedModels.includes(id),
                            );
                            return (
                              <label
                                key={group.key}
                                className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-accent/60"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleAllowedModelGroup(group.modelIds)}
                                  className="size-3.5 shrink-0 rounded accent-primary"
                                />
                                <span className="truncate font-medium">{group.baseName}</span>
                                <span className="ml-auto truncate font-mono text-[10px] text-muted-foreground">
                                  {group.levels.length > 0
                                    ? group.levels.join(' / ')
                                    : group.modelIds[0]}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      ) : editAllowedModels.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {editAllowedModels.map((id) => (
                            <span
                              key={id}
                              className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 font-mono text-[11px]"
                            >
                              {id}
                              <button
                                type="button"
                                onClick={() => toggleAllowedModelGroup([id])}
                                className="cursor-pointer text-muted-foreground hover:text-foreground"
                              >
                                <X className="size-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        type="button"
                        size="sm"
                        disabled={saving}
                        onClick={() => void handleSaveSelected()}
                      >
                        {t('settings.acp.save')}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
