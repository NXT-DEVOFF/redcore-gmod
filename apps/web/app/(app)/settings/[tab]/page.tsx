import type * as React from 'react';
import SettingsTabView from './view';

/** Export statique : les onglets sont connus, on les pre-rend tous. */
export function generateStaticParams(): Array<{ tab: string }> {
  return ['branding', 'patchnotes', 'integrations', 'billing', 'staff', 'audit', 'security', 'api'].map((tab) => ({ tab }));
}

export default function SettingsTabPage(): React.ReactElement {
  return <SettingsTabView />;
}
