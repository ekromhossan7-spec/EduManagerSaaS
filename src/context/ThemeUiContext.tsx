import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { buildThemeCssVariables, DEFAULT_UI_THEME, UI_TEXT_REGISTRY } from '../lib/uiRegistry.ts';
import type { UiThemeConfig } from '../types/index.ts';
import { useAuth } from './AuthContext.tsx';

interface EffectiveUiConfigResponse {
  scope: 'global' | 'super_admin' | 'institute';
  organizationId?: number;
  brandColor: string;
  logoUrl: string;
  effectiveTheme: UiThemeConfig;
  effectiveTextOverrides: Record<string, string>;
  globalTheme?: UiThemeConfig;
  globalTextOverrides?: Record<string, string>;
  canCustomizeUi: boolean;
}

interface ThemeUiContextValue {
  scope: 'global' | 'super_admin' | 'institute';
  brandColor: string;
  logoUrl: string;
  effectiveTheme: UiThemeConfig;
  effectiveTextOverrides: Record<string, string>;
  globalTheme: UiThemeConfig;
  globalTextOverrides: Record<string, string>;
  isThemedScope: boolean;
  themedStyleVars: React.CSSProperties;
  t: (key: string, fallback?: string) => string;
  reloadUiConfig: () => Promise<void>;
}

const DEFAULT_MAP = new Map(UI_TEXT_REGISTRY.map((item) => [item.key, item.defaultValue]));

const ThemeUiContext = createContext<ThemeUiContextValue | undefined>(undefined);

export function ThemeUiProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [config, setConfig] = useState<EffectiveUiConfigResponse>({
    scope: 'global',
    brandColor: '#1d4ed8',
    logoUrl: '',
    effectiveTheme: {},
    effectiveTextOverrides: {},
    canCustomizeUi: false,
  });

  const reloadUiConfig = useCallback(async () => {
    try {
      const data = await apiFetch<EffectiveUiConfigResponse>('/api/ui-config/effective');
      setConfig(data);
    } catch {
      // keep safe defaults
    }
  }, []);

  useEffect(() => {
    reloadUiConfig();
  }, [reloadUiConfig, user?.id, user?.organizationId, user?.organizationBrandColor, user?.organizationLogoUrl, user?.primaryRole, user?.canCustomizeUi]);

  const isThemedScope = config.scope !== 'super_admin';

  const effectiveBrandColor =
    user && user.primaryRole !== 'super_admin'
      ? user.organizationBrandColor || config.brandColor || DEFAULT_UI_THEME.primaryColor
      : '#1d4ed8';

  const effectiveLogoUrl =
    user && user.primaryRole !== 'super_admin'
      ? user.organizationLogoUrl || config.logoUrl || ''
      : '';

  const themedStyleVars = useMemo(() => {
    if (!isThemedScope) return {} as React.CSSProperties;
    return buildThemeCssVariables(config.effectiveTheme, effectiveBrandColor) as React.CSSProperties;
  }, [isThemedScope, config.effectiveTheme, effectiveBrandColor]);

  const t = useCallback(
    (key: string, fallback?: string): string => {
      if (isThemedScope) {
        const override = config.effectiveTextOverrides[key];
        if (override && override.trim()) return override;
      }
      return fallback ?? DEFAULT_MAP.get(key) ?? key;
    },
    [isThemedScope, config.effectiveTextOverrides]
  );

  return (
    <ThemeUiContext.Provider
      value={{
        scope: config.scope,
        brandColor: effectiveBrandColor,
        logoUrl: effectiveLogoUrl,
        effectiveTheme: config.effectiveTheme,
        effectiveTextOverrides: config.effectiveTextOverrides,
        globalTheme: config.globalTheme || {},
        globalTextOverrides: config.globalTextOverrides || {},
        isThemedScope,
        themedStyleVars,
        t,
        reloadUiConfig,
      }}
    >
      {children}
    </ThemeUiContext.Provider>
  );
}

export function useUiConfig(): ThemeUiContextValue {
  const ctx = useContext(ThemeUiContext);
  if (!ctx) {
    throw new Error('useUiConfig must be used within ThemeUiProvider');
  }
  return ctx;
}
