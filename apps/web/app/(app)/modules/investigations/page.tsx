import type * as React from 'react';
'use client';

import OperationsWorkspace from '../_operations/operations-workspace';

export default function Page(): React.ReactElement {
  return <OperationsWorkspace mode="investigations" />;
}
