'use client';

import { ChatPanel } from '@medigrant/chatbot/panel';
import { API_URL } from '@/lib/api';

// Marketplace mode: no hospital key, so the assistant searches across all hospitals.
export function ChatSection() {
  return <ChatPanel apiBase={API_URL} />;
}
