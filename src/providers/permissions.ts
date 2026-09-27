import { browser } from 'wxt/browser';
import type { ProviderId } from '../domain/digest';
import { getProviderConfig } from './config';

export type PermissionApi = {
  request: (permissions: { origins: string[] }) => Promise<boolean>;
  contains: (permissions: { origins: string[] }) => Promise<boolean>;
};

export function requestProviderPermission(
  provider: ProviderId,
  permissions: PermissionApi = browser.permissions,
): Promise<boolean> {
  return permissions.request({ origins: [getProviderConfig(provider).origin] });
}

export function containsProviderPermission(
  provider: ProviderId,
  permissions: PermissionApi = browser.permissions,
): Promise<boolean> {
  return permissions.contains({ origins: [getProviderConfig(provider).origin] });
}
