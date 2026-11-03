'use client';

import { ChatPanel } from '@medigrant/chatbot/panel';
import { Bot } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { API_URL, PAYMENTS_URL } from '@/lib/api';

// The booking assistant, opened from any page. Marketplace mode: no hospital key, so it searches all hospitals.
export function AssistantSheet() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button size="sm">
          <Bot className="size-4" />
          <span className="hidden sm:inline">Ask the assistant</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="flex w-full flex-col gap-0 p-0 sm:max-w-xl data-[side=right]:sm:max-w-xl [--chat-brand:#0f766e] [--chat-brand-ink:#ffffff]">
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>Booking assistant</SheetTitle>
          <SheetDescription>Describe what you need. The assistant finds a doctor and a time.</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 bg-slate-50">
          <ChatPanel apiBase={API_URL} paymentsBase={PAYMENTS_URL} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
