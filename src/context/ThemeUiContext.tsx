import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { DEFAULT_LOGIN_PAGE_CONFIG, mergeLoginPageConfig } from '../lib/loginPageDefaults.ts';
import { buildThemeCssVariables, DEFAULT_UI_THEME, UI_TEXT_REGISTRY } from '../lib/uiRegistry.ts';
import type { LoginPageConfig, UiThemeConfig } from '../types/index.ts';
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
  loginPageConfig: LoginPageConfig;
  t: (key: string, fallback?: string) => string;
  reloadUiConfig: () => Promise<void>;
  reloadLoginConfig: () => Promise<void>;
}

const DEFAULT_MAP = new Map(UI_TEXT_REGISTRY.map((item) => [item.key, item.defaultValue]));
const FALLBACK_DOC_TITLE = 'EduManage SaaS — Multi-Tenant Education Management Platform';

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
  const [loginPageConfig, setLoginPageConfig] = useState<LoginPageConfig>(() =>
    mergeLoginPageConfig(DEFAULT_LOGIN_PAGE_CONFIG)
  );

  const reloadUiConfig = useCallback(async () => {
    try {
      const data = await apiFetch<EffectiveUiConfigResponse>('/api/ui-config/effective');
      if (data && typeof data === 'object') {
        setConfig({
          scope: data.scope || 'global',
          organizationId: data.organizationId,
          brandColor: data.brandColor || '#1d4ed8',
          logoUrl: data.logoUrl || '',
          effectiveTheme: data.effectiveTheme && typeof data.effectiveTheme === 'object' ? data.effectiveTheme : {},
          effectiveTextOverrides:
            data.effectiveTextOverrides && typeof data.effectiveTextOverrides === 'object'
              ? data.effectiveTextOverrides
              : {},
          globalTheme: data.globalTheme && typeof data.globalTheme === 'object' ? data.globalTheme : {},
          globalTextOverrides:
            data.globalTextOverrides && typeof data.globalTextOverrides === 'object'
              ? data.globalTextOverrides
              : {},
          canCustomizeUi: Boolean(data.canCustomizeUi),
        });
      }
    } catch {
      // keep safe defaults
    }
  }, []);

  const reloadLoginConfig = useCallback(async () => {
    try {
      const data = await apiFetch<{ config: Partial<LoginPageConfig> }>('/api/login-config');
      if (data && data.config && typeof data.config === 'object') {
        setLoginPageConfig(mergeLoginPageConfig(data.config));
      }
    } catch {
      // keep safe defaults
    }
  }, []);

  useEffect(() => {
    reloadUiConfig();
  }, [
    reloadUiConfig,
    user?.id,
    user?.organizationId,
    user?.organizationBrandColor,
    user?.organizationLogoUrl,
    user?.primaryRole,
    user?.canCustomizeUi,
  ]);

  useEffect(() => {
    reloadLoginConfig();
  }, [reloadLoginConfig]);

  // Apply browser title & favicon dynamically from published login/platform branding
  useEffect(() => {
    const nextTitle = !user
      ? loginPageConfig.loginPageTitle?.trim() ||
        loginPageConfig.platformTabTitle?.trim() ||
        FALLBACK_DOC_TITLE
      : loginPageConfig.platformTabTitle?.trim() || FALLBACK_DOC_TITLE;

    document.title = nextTitle;

    const existingFavicon = document.querySelector<HTMLLinkElement>('link[data-dynamic-favicon="true"]');
    if (loginPageConfig.faviconUrl) {
      if (existingFavicon) {
        existingFavicon.href = loginPageConfig.faviconUrl;
      } else {
        const link = document.createElement('link');
        link.rel = 'icon';
        link.setAttribute('data-dynamic-favicon', 'true');
        link.href = loginPageConfig.faviconUrl;
        document.head.appendChild(link);
      }
    } else if (existingFavicon) {
      existingFavicon.remove();
    }
  }, [user, loginPageConfig.loginPageTitle, loginPageConfig.platformTabTitle, loginPageConfig.faviconUrl]);

  const isThemedScope = config.scope !== 'super_admin';

  const effectiveBrandColor =
    user && user.primaryRole !== 'super_admin'
      ? user.organizationBrandColor || config.brandColor || DEFAULT_UI_THEME.primaryColor
      : '#1d4ed8';

  const effectiveLogoUrl =
    user && user.primaryRole !== 'super_admin'
      ? user.organizationLogoUrl || config.logoUrl || ''
      : '';

  const safeEffectiveTheme = config.effectiveTheme ?? {};
  const safeEffectiveTextOverrides = config.effectiveTextOverrides ?? {};

  const themedStyleVars = useMemo(() => {
    if (!isThemedScope) return {} as React.CSSProperties;
    return buildThemeCssVariables(safeEffectiveTheme, effectiveBrandColor) as React.CSSProperties;
  }, [isThemedScope, safeEffectiveTheme, effectiveBrandColor]);

  const t = useCallback(
    (key: string, fallback?: string): string => {
      if (isThemedScope) {
        const override = safeEffectiveTextOverrides[key];
        if (override && override.trim()) return override;
      }
      return fallback ?? DEFAULT_MAP.get(key) ?? key;
    },
    [isThemedScope, safeEffectiveTextOverrides]
  );

  return (
    <ThemeUiContext.Provider
      value={{
        scope: config.scope,
        brandColor: effectiveBrandColor,
        logoUrl: effectiveLogoUrl,
        effectiveTheme: safeEffectiveTheme,
        effectiveTextOverrides: safeEffectiveTextOverrides,
        globalTheme: config.globalTheme || {},
        globalTextOverrides: config.globalTextOverrides || {},
        isThemedScope,
        themedStyleVars,
        loginPageConfig,
        t,
        reloadUiConfig,
        reloadLoginConfig,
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
