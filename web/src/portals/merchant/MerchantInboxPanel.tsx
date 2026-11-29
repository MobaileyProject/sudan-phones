import React from 'react';
import { UnifiedMessagesView } from '../../components/UnifiedMessagesView';

export function MerchantInboxPanel({
  initialThreadKey,
  onInitialThreadConsumed,
  onUnreadCountChange,
}: {
  initialThreadKey?: string | null;
  onInitialThreadConsumed?: () => void;
  onUnreadCountChange?: (totalUnread: number) => void;
}) {
  return (
    <UnifiedMessagesView
      mode="merchant"
      initialThreadKey={initialThreadKey}
      onInitialThreadConsumed={onInitialThreadConsumed}
      onUnreadCountChange={onUnreadCountChange}
    />
  );
}
